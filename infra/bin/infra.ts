import dotenv from 'dotenv';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: resolve(dirname(fileURLToPath(import.meta.url)), '..', '.env') });

import 'source-map-support/register';
import { App } from 'aws-cdk-lib';
import { PlatformStack } from '../lib/platform-stack.js';
import { BackendStack } from '../lib/backend-stack.js';
import { FrontendStack } from '../lib/frontend-stack.js';

const app = new App();

const env = {
  account: process.env.CDK_DEFAULT_ACCOUNT,
  region: process.env.CDK_DEFAULT_REGION ?? 'us-east-1',
};

const platform = new PlatformStack(app, 'MeridianPlatform', { env });

const backend = new BackendStack(app, 'MeridianBackend', { env });
backend.addDependency(platform);

const frontend = new FrontendStack(app, 'MeridianFrontend', {
  env,
  domainName: app.node.tryGetContext('domainName') ?? 'example.com',
  subdomain: app.node.tryGetContext('subdomain') ?? 'meridian',
});
frontend.addDependency(backend);
