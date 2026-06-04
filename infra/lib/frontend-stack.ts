import {
  Stack, StackProps, RemovalPolicy, Duration, CfnOutput, Fn,
} from 'aws-cdk-lib';
import type { Construct } from 'constructs';
import { Bucket, BlockPublicAccess } from 'aws-cdk-lib/aws-s3';
import {
  Distribution, ViewerProtocolPolicy,
  AllowedMethods, CachePolicy, OriginRequestPolicy,
  Function as CfFunction, FunctionCode, FunctionEventType,
} from 'aws-cdk-lib/aws-cloudfront';
import { S3BucketOrigin, HttpOrigin } from 'aws-cdk-lib/aws-cloudfront-origins';
import {
  Certificate, CertificateValidation,
} from 'aws-cdk-lib/aws-certificatemanager';
import {
  ARecord, HostedZone, RecordTarget,
} from 'aws-cdk-lib/aws-route53';
import { CloudFrontTarget } from 'aws-cdk-lib/aws-route53-targets';
import { BucketDeployment, Source } from 'aws-cdk-lib/aws-s3-deployment';
import { StringParameter } from 'aws-cdk-lib/aws-ssm';
import { SSM } from './ssm-paths.js';

import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

interface FrontendStackProps extends StackProps {
  domainName: string;
  subdomain: string;
}

export class FrontendStack extends Stack {
  constructor(scope: Construct, id: string, props: FrontendStackProps) {
    super(scope, id, props);

    const fullDomain = `${props.subdomain}.${props.domainName}`;

    const zone = HostedZone.fromLookup(this, 'Zone', {
      domainName: props.domainName,
    });

    const certificate = new Certificate(this, 'Certificate', {
      domainName: fullDomain,
      validation: CertificateValidation.fromDns(zone),
    });

    const siteBucket = new Bucket(this, 'SiteBucket', {
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
    });

    const apiUrl = StringParameter.valueForStringParameter(this, SSM.API_URL);
    const apiDomain = Fn.select(2, Fn.split('/', apiUrl));

    const spaRewrite = new CfFunction(this, 'SpaRewrite', {
      code: FunctionCode.fromInline([
        'function handler(event) {',
        '  var req = event.request;',
        '  var uri = req.uri;',
        '  if (uri === "/" || uri.indexOf(".") > -1) return req;',
        '  req.uri = "/index.html";',
        '  return req;',
        '}',
      ].join('\n')),
    });

    const distribution = new Distribution(this, 'Distribution', {
      defaultBehavior: {
        origin: S3BucketOrigin.withOriginAccessControl(siteBucket),
        viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        functionAssociations: [{
          function: spaRewrite,
          eventType: FunctionEventType.VIEWER_REQUEST,
        }],
      },
      additionalBehaviors: {
        '/api/*': {
          origin: new HttpOrigin(apiDomain),
          viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          allowedMethods: AllowedMethods.ALLOW_ALL,
          cachePolicy: CachePolicy.CACHING_DISABLED,
          originRequestPolicy: OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
        },
      },
      domainNames: [fullDomain],
      certificate,
      defaultRootObject: 'index.html',
    });

    new ARecord(this, 'AliasRecord', {
      zone,
      recordName: props.subdomain,
      target: RecordTarget.fromAlias(new CloudFrontTarget(distribution)),
    });

    new BucketDeployment(this, 'DeployWebsite', {
      sources: [Source.asset(path.join(__dirname, '..', '..', 'meridian', 'dist'))],
      destinationBucket: siteBucket,
      distribution,
      distributionPaths: ['/*'],
    });

    new CfnOutput(this, 'SiteUrl', { value: `https://${fullDomain}` });
    new CfnOutput(this, 'DistributionId', {
      value: distribution.distributionId,
    });
  }
}
