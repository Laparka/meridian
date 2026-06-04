import { Stack, StackProps, RemovalPolicy } from 'aws-cdk-lib';
import type { Construct } from 'constructs';
import {
  Table, BillingMode, AttributeType, StreamViewType, ProjectionType,
} from 'aws-cdk-lib/aws-dynamodb';
import { StringParameter } from 'aws-cdk-lib/aws-ssm';
import { Runtime, StartingPosition, FilterCriteria, FilterRule } from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction, OutputFormat } from 'aws-cdk-lib/aws-lambda-nodejs';
import { DynamoEventSource } from 'aws-cdk-lib/aws-lambda-event-sources';
import { SSM } from './ssm-paths.js';

import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export class PlatformStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    const table = new Table(this, 'MeridianTable', {
      partitionKey: { name: 'PK', type: AttributeType.STRING },
      sortKey: { name: 'SK', type: AttributeType.STRING },
      billingMode: BillingMode.PAY_PER_REQUEST,
      removalPolicy: RemovalPolicy.RETAIN,
      stream: StreamViewType.NEW_AND_OLD_IMAGES,
    });

    table.addLocalSecondaryIndex({
      indexName: 'OwnerIdIndex',
      sortKey: { name: 'owner_id', type: AttributeType.STRING },
      projectionType: ProjectionType.ALL,
    });

    new StringParameter(this, 'TableNameParam', {
      parameterName: SSM.TABLE_NAME,
      stringValue: table.tableName,
    });
    new StringParameter(this, 'TableArnParam', {
      parameterName: SSM.TABLE_ARN,
      stringValue: table.tableArn,
    });

    // DDB stream filter: PK exists is intentionally broad because DynamoDB stream
    // filtering does not support `contains` for string patterns and the
    // tenant-prefixed PK prevents using `prefix`. Each processor applies its own
    // `isMemberRecord()` guard to skip irrelevant record types at the application
    // level. Loop safety is maintained because each processor writes to a
    // different entity type than what it reads (see processor header comments).
    const memberStreamFilter = [
      FilterCriteria.filter({
        dynamodb: {
          Keys: { PK: { S: FilterRule.exists() } },
        },
      }),
    ];

    const membershipCounter = new NodejsFunction(this, 'MembershipCounter', {
      entry: path.join(__dirname, 'stream-processors', 'membership-counter.ts'),
      handler: 'handler',
      runtime: Runtime.NODEJS_20_X,
      environment: { TABLE_NAME: table.tableName },
      bundling: {
        format: OutputFormat.ESM,
        minify: true,
        sourceMap: true,
        externalModules: ['@aws-sdk/*'],
      },
    });

    table.grantReadWriteData(membershipCounter);

    membershipCounter.addEventSource(new DynamoEventSource(table, {
      startingPosition: StartingPosition.TRIM_HORIZON,
      batchSize: 25,
      retryAttempts: 3,
      filters: memberStreamFilter,
    }));

    const memberProfileSync = new NodejsFunction(this, 'MemberProfileSync', {
      entry: path.join(__dirname, 'stream-processors', 'member-profile-sync.ts'),
      handler: 'handler',
      runtime: Runtime.NODEJS_20_X,
      environment: { TABLE_NAME: table.tableName },
      bundling: {
        format: OutputFormat.ESM,
        minify: true,
        sourceMap: true,
        externalModules: ['@aws-sdk/*'],
      },
    });

    table.grantReadWriteData(memberProfileSync);

    memberProfileSync.addEventSource(new DynamoEventSource(table, {
      startingPosition: StartingPosition.TRIM_HORIZON,
      batchSize: 25,
      retryAttempts: 3,
      filters: memberStreamFilter,
    }));
  }
}
