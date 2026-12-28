const workosClientId = process.env.WORKOS_CLIENT_ID;
const workosIssuer = process.env.WORKOS_ISSUER ?? "https://api.workos.com/user_management";

export default {
  providers: workosClientId
    ? [
        {
          type: "customJwt",
          issuer: workosIssuer,
          applicationID: workosClientId,
          jwks: `${workosIssuer}/jwks/${workosClientId}`,
          algorithm: "RS256",
        },
      ]
    : [],
};
