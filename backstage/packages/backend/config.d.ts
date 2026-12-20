export interface Config {
  platform?: {
    /** Catalog identity mapping for OIDC sign-in in this deployment. */
    oidcSignIn?: {
      /** Name of a string claim supplied by the OIDC UserInfo endpoint. */
      claim: string;
      /** Catalog User field to match against the claim. */
      match: 'entityName' | 'profileEmail';
    };
  };
}
