// The application's components, by name: a provider each, made once, on first use
// (docs/runtime-application-architecture.md §24). No scopes, no tokens, no wiring by type, no
// decorators: a provider asks the container for what it needs, so replacing one component (in the
// application's `configure(c)`) changes nothing else.

/** Makes a component, from the others it asks the container for. */
import { AsyncLocalStorage } from "node:async_hooks";

export type Provider<T = unknown> = (c: Container) => T | Promise<T>;
/** A replaceable capability implementation, expressed entirely in core-owned terms. */
export type AdapterPlugin<T = unknown> = {
  id: string;
  capability: string;
  apiVersion: 1;
  create: Provider<T>;
};

export class Container {
  readonly #providers = new Map<string, Provider>();
  readonly #plugins = new Map<string, AdapterPlugin>();
  readonly #chosenPlugins = new Map<string, string>();
  readonly #made = new Map<string, Promise<unknown>>();
  readonly #values = new Map<string, unknown>();
  readonly #resolution = new AsyncLocalStorage<string[]>();

  /** Registers (or replaces) how a component is made. Refused once it has been made. */
  provide<T>(name: string, provider: Provider<T>): this {
    if (this.#made.has(name)) throw new Error(`The component "${name}" is already made: provide it before the application starts`);
    this.#providers.set(name, provider);
    return this;
  }

  /**
   * Installs an adapter once. It provides its capability only when selected (`selectPlugin`, or
   * MDE_ADAPTERS), or when nothing provides that capability yet: registering an alternative never
   * silently replaces an existing provider, such as the built-in store.
   */
  registerPlugin<T>(plugin: AdapterPlugin<T>): this {
    if (!plugin.id || !plugin.capability || plugin.apiVersion !== 1) throw new Error("Invalid adapter plugin contract");
    if (this.#plugins.has(plugin.id)) throw new Error(`Duplicate adapter plugin: ${plugin.id}`);
    this.#plugins.set(plugin.id, plugin as AdapterPlugin);
    if (!this.#chosenPlugins.has(plugin.capability) && !this.#providers.has(plugin.capability)) this.selectPlugin(plugin.capability, plugin.id);
    return this;
  }

  /** Choose a registered adapter before its capability has been constructed. */
  selectPlugin(capability: string, id: string): this {
    const plugin = this.#plugins.get(id);
    if (!plugin || plugin.capability !== capability) throw new Error(`No adapter plugin ${id} for ${capability}`);
    this.provide(capability, plugin.create);
    this.#chosenPlugins.set(capability, id);
    return this;
  }

  has(name: string) { return this.#providers.has(name); }

  /** The component, made on first use; a component that needs itself, through others, is an error naming the chain. */
  async get<T = unknown>(name: string): Promise<T> {
    // Components are made one at a time (each provider awaits what it needs), so the chain being
    // made is one list; asking for one already in it is a circle, which would otherwise wait forever.
    const chain = this.#resolution.getStore() ?? [];
    if (chain.includes(name)) throw new Error(`Components need each other in a circle: ${[...chain, name].join(" → ")}`);
    const made = this.#made.get(name);
    if (made) return made as Promise<T>;
    const provider = this.#providers.get(name);
    if (!provider) throw new Error(`No component "${name}"${chain.length ? ` (needed by ${chain.at(-1)})` : ""}`);
    const making = this.#resolution.run([...chain, name], () => Promise.resolve().then(() => provider(this)));
    this.#made.set(name, making);
    try {
      const value = await making;
      this.#values.set(name, value);
      return value as T;
    } catch (error) {
      this.#made.delete(name);
      throw error;
    }
  }

  /** A component already made, without waiting; an error when it is not made yet. */
  resolved<T = unknown>(name: string): T {
    if (!this.#values.has(name)) throw new Error(`The component "${name}" is not made yet: the application has not started`);
    return this.#values.get(name) as T;
  }


  /** Dispose resolved plugin/provider instances, in reverse creation order. */
  async dispose(excluded: readonly string[] = []): Promise<void> {
    const skip = new Set(excluded);
    const errors: unknown[] = [];
    for (const [name, value] of [...this.#values.entries()].reverse()) {
      if (skip.has(name)) continue;
      try {
        const component = value as { stop?: () => unknown; close?: () => unknown } | null;
        if (typeof component?.stop === "function") await component.stop();
        else if (typeof component?.close === "function") await component.close();
      } catch (error) { errors.push(error); }
    }
    if (errors.length) throw new AggregateError(errors, "Adapter shutdown failed");
  }

  /** The names of the components made so far, in the order they were made. */
  get madeNames() { return [...this.#values.keys()]; }
}
