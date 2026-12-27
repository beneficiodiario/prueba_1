import type { OAuthClientInformationMixed, OAuthClientProvider, OAuthDiscoveryState, OAuthTokens } from "@modelcontextprotocol/client";

/** Lo que un asistente guarda en su lado de la conexión. */
export class TestProvider implements OAuthClientProvider {
  authorizationUrl: URL | null = null;
  registered: OAuthClientInformationMixed | undefined;
  saved: OAuthTokens | undefined;
  private verifier = "";

  private discovery: OAuthDiscoveryState | undefined;

  constructor(
    readonly redirectUrl: string,
    readonly clientName = "Asistente de prueba",
    readonly clientMetadataUrl?: string,
  ) {}

  get clientMetadata() {
    return { client_name: this.clientName, redirect_uris: [this.redirectUrl], token_endpoint_auth_method: "none" };
  }
  state = () => "estado-de-prueba";
  clientInformation = () => this.registered;
  saveClientInformation = (info: OAuthClientInformationMixed) => {
    this.registered = info;
  };
  tokens = () => this.saved;
  saveTokens = (tokens: OAuthTokens) => {
    this.saved = tokens;
  };
  redirectToAuthorization = (url: URL) => {
    this.authorizationUrl = url;
  };
  saveCodeVerifier = (verifier: string) => {
    this.verifier = verifier;
  };
  codeVerifier = () => this.verifier;
  saveDiscoveryState = (state: OAuthDiscoveryState) => {
    this.discovery = state;
  };
  discoveryState = () => this.discovery;
  invalidateCredentials = (scope: string) => {
    if (scope === "all" || scope === "tokens") this.saved = undefined;
  };
}
