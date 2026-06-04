import { SignJWT, jwtVerify } from 'jose';
import { getSecret } from '../../shared/secrets';

export interface MeridianJwtPayload {
  sub: string;
  tid: string;
  email: string;
  plan: string;
}

const ISSUER = 'meridian';
const EXPIRY = '1h';

async function getKey(): Promise<Uint8Array> {
  const secret = await getSecret('JWT_SECRET', 'JWT_SECRET_ARN');
  return new TextEncoder().encode(secret);
}

export async function signJwt(payload: MeridianJwtPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setIssuer(ISSUER)
    .setExpirationTime(EXPIRY)
    .sign(await getKey());
}

export async function verifyJwt(token: string): Promise<MeridianJwtPayload> {
  const { payload } = await jwtVerify(token, await getKey(), {
    issuer: ISSUER,
    algorithms: ['HS256'],
  });

  const sub = payload.sub as string | undefined;
  const tid = payload.tid as string | undefined;
  const email = payload.email as string | undefined;
  const plan = payload.plan as string | undefined;

  if (!sub || !tid || !email || !plan) {
    throw new Error('JWT missing required claims (sub, tid, email, plan)');
  }

  return { sub, tid, email, plan };
}
