// How a page opens another (mde specs/design/framework/pages-by-convention.md, "The page catalog"): it never names a
// page. It asks for an entity and a function ({ entity, function, record? }); the application (RuntimeApp) resolves it
// through the page catalog for the person's roles. Panels read it from this context; with none (a page drawn alone),
// nothing is a link.
import { createContext, useContext } from 'react';

/** { href(link) -> string | null, open(link) -> boolean }: null when no page performs the link for this person. */
export const Navigation = createContext(null);

export const useNavigation = () => useContext(Navigation);
