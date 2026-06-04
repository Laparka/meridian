import {
  SecretsManagerClient,
  GetSecretValueCommand,
} from '@aws-sdk/client-secrets-manager';

const client = new SecretsManagerClient({});

// Cached promise-per-ARN. The same Lambda container reuses the resolved value
// across invocations, so cold-start cost is paid only once per container.
const cache = new Map<string, Promise<string>>();

/**
 * Resolve a secret value, preferring a plaintext env var when present.
 *
 * Production Lambdas receive only `${arnEnvKey}` (e.g. `JWT_SECRET_ARN`) and
 * fall through to Secrets Manager. Unit tests set the plaintext env var
 * directly (e.g. `process.env.JWT_SECRET = 'test-secret'`) and never touch the
 * network.
 */
export async function getSecret(
  envKey: string,
  arnEnvKey: string,
): Promise<string> {
  const direct = process.env[envKey];
  if (direct) return direct;

  const arn = process.env[arnEnvKey];
  if (!arn) {
    throw new Error(
      `Neither ${envKey} nor ${arnEnvKey} environment variable is set`,
    );
  }

  let p = cache.get(arn);
  if (!p) {
    p = client
      .send(new GetSecretValueCommand({ SecretId: arn }))
      .then((response) => {
        if (!response.SecretString) {
          throw new Error(`Secret ${arn} has no SecretString value`);
        }
        return response.SecretString;
      })
      .catch((err) => {
        cache.delete(arn);
        throw err;
      });
    cache.set(arn, p);
  }
  return p;
}
