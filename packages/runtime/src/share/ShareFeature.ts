// The Method's optional Features the Share component realizes (method/optional-features/collaboration/).
export const ShareFeature = {
  Annotations: "annotations",
  Messaging: "messaging",
  Sharing: "sharing",
} as const;

export type ShareFeatureId = typeof ShareFeature[keyof typeof ShareFeature];
