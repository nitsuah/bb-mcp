import type { ProviderManifest as PublicProviderManifest } from "./client-sdk.js";
import type { ProviderManifest as SourceProviderManifest } from "./manifest.js";

type Assert<T extends true> = T;
type PublicManifestMatchesSource = Assert<
  PublicProviderManifest extends SourceProviderManifest ? true : false
>;

export type { PublicManifestMatchesSource };
