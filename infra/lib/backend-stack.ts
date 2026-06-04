import { Stack, StackProps, Duration } from 'aws-cdk-lib';
import type { Construct } from 'constructs';
import { Runtime } from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction, OutputFormat } from 'aws-cdk-lib/aws-lambda-nodejs';
import {
  HttpApi, HttpMethod, CfnStage,
} from 'aws-cdk-lib/aws-apigatewayv2';
import {
  HttpLambdaIntegration,
} from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import {
  HttpLambdaAuthorizer, HttpLambdaResponseType,
} from 'aws-cdk-lib/aws-apigatewayv2-authorizers';
import { Table } from 'aws-cdk-lib/aws-dynamodb';
import { Secret } from 'aws-cdk-lib/aws-secretsmanager';
import { StringParameter } from 'aws-cdk-lib/aws-ssm';
import { SSM } from './ssm-paths.js';

import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

type RouteAccess = 'rw' | 'r' | 'none';

interface HandlerRoute {
  name: string;
  entry: string;
  method: HttpMethod;
  path: string;
  noAuth?: boolean;
  access?: RouteAccess;
  extraEnv?: Record<string, string>;
}

const REPO_ROOT = path.join(__dirname, '..', '..');
const BACKEND_DIR = path.join(REPO_ROOT, 'backend');

function entry(relative: string): string {
  return path.join(BACKEND_DIR, relative);
}

const routes: HandlerRoute[] = [
  // Auth
  { name: 'GoogleSignIn', entry: entry('handlers/auth/google-sign-in.ts'), method: HttpMethod.POST, path: '/api/auth/google', noAuth: true },
  { name: 'GetMe', entry: entry('handlers/auth/get-me.ts'), method: HttpMethod.GET, path: '/api/auth/me', access: 'r' },
  { name: 'Logout', entry: entry('handlers/auth/logout.ts'), method: HttpMethod.POST, path: '/api/auth/logout', noAuth: true, access: 'none' },

  // Workspace
  { name: 'ListWorkspaces', entry: entry('handlers/workspace/list-workspaces.ts'), method: HttpMethod.GET, path: '/api/workspaces', access: 'r' },
  { name: 'CreateWorkspace', entry: entry('handlers/workspace/create-workspace.ts'), method: HttpMethod.POST, path: '/api/workspaces' },
  { name: 'GetWorkspace', entry: entry('handlers/workspace/get-workspace.ts'), method: HttpMethod.GET, path: '/api/workspaces/{wsId}', access: 'r' },
  { name: 'DeleteWorkspace', entry: entry('handlers/workspace/delete-workspace.ts'), method: HttpMethod.DELETE, path: '/api/workspaces/{wsId}' },

  // Availability
  { name: 'GetAvailability', entry: entry('handlers/availability/get-availability.ts'), method: HttpMethod.GET, path: '/api/workspaces/{wsId}/availability', access: 'r' },
  { name: 'CreateAvailability', entry: entry('handlers/availability/create-availability.ts'), method: HttpMethod.POST, path: '/api/workspaces/{wsId}/availability' },
  { name: 'UpdateAvailability', entry: entry('handlers/availability/update-availability.ts'), method: HttpMethod.PATCH, path: '/api/workspaces/{wsId}/availability/{id}' },
  { name: 'DeleteAvailability', entry: entry('handlers/availability/delete-availability.ts'), method: HttpMethod.DELETE, path: '/api/workspaces/{wsId}/availability/{id}' },
  { name: 'GetUnavailability', entry: entry('handlers/availability/get-unavailability.ts'), method: HttpMethod.GET, path: '/api/workspaces/{wsId}/calendar/unavailability', access: 'r' },
  { name: 'CreateUnavailability', entry: entry('handlers/availability/create-unavailability.ts'), method: HttpMethod.POST, path: '/api/workspaces/{wsId}/calendar/unavailability' },
  { name: 'DeleteUnavailability', entry: entry('handlers/availability/delete-unavailability.ts'), method: HttpMethod.POST, path: '/api/workspaces/{wsId}/calendar/unavailability/delete' },

  // Team Management
  { name: 'GetCurrentMember', entry: entry('handlers/team-management/get-current-member.ts'), method: HttpMethod.GET, path: '/api/workspaces/{wsId}/members/me', access: 'r' },
  { name: 'UpdateMemberProfile', entry: entry('handlers/team-management/update-member-profile.ts'), method: HttpMethod.PATCH, path: '/api/workspaces/{wsId}/members/me' },
  { name: 'ListMembers', entry: entry('handlers/team-management/list-members.ts'), method: HttpMethod.GET, path: '/api/workspaces/{wsId}/members', access: 'r' },
  { name: 'GetMember', entry: entry('handlers/team-management/get-member.ts'), method: HttpMethod.GET, path: '/api/workspaces/{wsId}/members/{id}', access: 'r' },
  { name: 'DeleteMember', entry: entry('handlers/team-management/delete-member.ts'), method: HttpMethod.DELETE, path: '/api/workspaces/{wsId}/members/{id}' },
  { name: 'ApproveMember', entry: entry('handlers/team-management/approve-member.ts'), method: HttpMethod.POST, path: '/api/workspaces/{wsId}/members/{id}/approve' },
  { name: 'RejectMember', entry: entry('handlers/team-management/reject-member.ts'), method: HttpMethod.POST, path: '/api/workspaces/{wsId}/members/{id}/reject' },

  // Invitation
  { name: 'CreateMemberInvitation', entry: entry('handlers/invitation/create-member-invitation.ts'), method: HttpMethod.POST, path: '/api/workspaces/{wsId}/invitations/member' },
  { name: 'CreatePublicInvitation', entry: entry('handlers/invitation/create-public-invitation.ts'), method: HttpMethod.POST, path: '/api/workspaces/{wsId}/invitations/public' },
  { name: 'ListInvitations', entry: entry('handlers/invitation/list-invitations.ts'), method: HttpMethod.GET, path: '/api/workspaces/{wsId}/invitations', access: 'r' },
  { name: 'RevokeInvitation', entry: entry('handlers/invitation/revoke-invitation.ts'), method: HttpMethod.DELETE, path: '/api/workspaces/{wsId}/invitations/{id}' },
  { name: 'GetInvitationInfo', entry: entry('handlers/invitation/get-invitation-info.ts'), method: HttpMethod.GET, path: '/api/invitations/{code}', noAuth: true, access: 'r' },
  { name: 'AcceptInvitation', entry: entry('handlers/invitation/accept-invitation.ts'), method: HttpMethod.POST, path: '/api/invitations/{code}/accept' },
  // DeclineInvitation is currently a no-op per modules/invitation/README.md, but kept at
  // 'rw' so a future implementation that records the decline doesn't silently 403.
  { name: 'DeclineInvitation', entry: entry('handlers/invitation/decline-invitation.ts'), method: HttpMethod.POST, path: '/api/invitations/{code}/decline' },
];

function requireEnv(name: string, strict: boolean): string {
  const value = process.env[name];
  if (!value && strict) {
    throw new Error(
      `Required environment variable ${name} is not set. ` +
      'Set it before running cdk deploy. See backend/.env.example for the full list.',
    );
  }
  return value ?? '';
}

export class BackendStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    const bundlingStacks = this.node.tryGetContext('aws:cdk:bundling-stacks') as string[] | undefined;
    const isBeingDeployed = !bundlingStacks || bundlingStacks.includes('**') || bundlingStacks.includes(this.stackName);

    const tableName = StringParameter.valueForStringParameter(this, SSM.TABLE_NAME);
    const tableArn = StringParameter.valueForStringParameter(this, SSM.TABLE_ARN);

    const table = Table.fromTableArn(this, 'MeridianTable', tableArn);

    const jwtSecretArn = StringParameter.valueForStringParameter(this, SSM.JWT_SECRET_ARN);
    const googleClientSecretArn = StringParameter.valueForStringParameter(this, SSM.GOOGLE_CLIENT_SECRET_ARN);
    const invitationHmacSecretArn = StringParameter.valueForStringParameter(this, SSM.INVITATION_HMAC_SECRET_ARN);

    const jwtSecret = Secret.fromSecretCompleteArn(this, 'JwtSecret', jwtSecretArn);
    const googleClientSecret = Secret.fromSecretCompleteArn(this, 'GoogleClientSecret', googleClientSecretArn);
    const invitationHmacSecret = Secret.fromSecretCompleteArn(this, 'InvitationHmacSecret', invitationHmacSecretArn);

    const googleClientId = requireEnv('GOOGLE_CLIENT_ID', isBeingDeployed);

    const lambdaDefaults = {
      projectRoot: REPO_ROOT,
      handler: 'handler',
      runtime: Runtime.NODEJS_20_X,
      memorySize: 512,
      timeout: Duration.seconds(15),
      bundling: {
        format: OutputFormat.ESM,
        minify: true,
        sourceMap: true,
        externalModules: ['@aws-sdk/*'],
      },
    };

    const authorizerFn = new NodejsFunction(this, 'JwtAuthorizer', {
      ...lambdaDefaults,
      entry: entry('authorizer/jwt-authorizer.ts'),
      environment: {
        JWT_SECRET_ARN: jwtSecretArn,
      },
    });
    jwtSecret.grantRead(authorizerFn);

    const authorizer = new HttpLambdaAuthorizer('MeridianAuthorizer', authorizerFn, {
      responseTypes: [HttpLambdaResponseType.SIMPLE],
      identitySource: ['$request.header.Cookie'],
      resultsCacheTtl: Duration.seconds(300),
    });

    const httpApi = new HttpApi(this, 'HttpApi');

    const defaultStage = httpApi.defaultStage?.node.defaultChild as CfnStage;
    defaultStage.addPropertyOverride('DefaultRouteSettings', {
      ThrottlingBurstLimit: 20,
      ThrottlingRateLimit: 10,
    });

    for (const route of routes) {
      const access: RouteAccess = route.access ?? 'rw';
      const normalizedEntry = route.entry.replaceAll('\\', '/');
      const isAuthHandler = normalizedEntry.includes('handlers/auth/');
      const isInvitationHandler = normalizedEntry.includes('handlers/invitation/');
      const isGoogleSignIn = route.name === 'GoogleSignIn';

      const env: Record<string, string> = {};
      if (access !== 'none') {
        env.TABLE_NAME = tableName;
      }
      if (isAuthHandler && access !== 'none') {
        // GoogleSignIn signs JWTs; GetMe reads them only via the authorizer's
        // upstream verification, but we keep JWT_SECRET_ARN scoped to the
        // /api/auth/* group to match the previous wiring.
        env.JWT_SECRET_ARN = jwtSecretArn;
      }
      if (isGoogleSignIn) {
        env.GOOGLE_CLIENT_ID = googleClientId;
        env.GOOGLE_CLIENT_SECRET_ARN = googleClientSecretArn;
      }
      if (isInvitationHandler) {
        env.INVITATION_HMAC_SECRET_ARN = invitationHmacSecretArn;
      }

      const fn = new NodejsFunction(this, route.name, {
        ...lambdaDefaults,
        entry: route.entry,
        environment: env,
      });

      switch (access) {
        case 'r':
          table.grantReadData(fn);
          break;
        case 'none':
          break;
        default:
          table.grantReadWriteData(fn);
      }

      if (isAuthHandler && access !== 'none') jwtSecret.grantRead(fn);
      if (isGoogleSignIn) googleClientSecret.grantRead(fn);
      if (isInvitationHandler) invitationHmacSecret.grantRead(fn);

      httpApi.addRoutes({
        path: route.path,
        methods: [route.method],
        integration: new HttpLambdaIntegration(`${route.name}Int`, fn),
        authorizer: route.noAuth ? undefined : authorizer,
      });
    }

    new StringParameter(this, 'ApiUrlParam', {
      parameterName: SSM.API_URL,
      stringValue: httpApi.apiEndpoint,
    });
  }
}
