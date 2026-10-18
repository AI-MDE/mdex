export interface ModelField {
  type?: string; entity?: string; foreignKey?: string; label?: string;
  generated?: boolean; rules?: string[]; action?: string; cardinality?: string;
  [key: string]: any;
}
