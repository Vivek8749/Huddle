/** Lambda entry point for the REST API (Amazon API Gateway HTTP API → Lambda). */
import type { APIGatewayProxyEventV2WithJWTAuthorizer, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { buildRouter } from '../app.js';
import { buildServices } from '../container.js';
import { fromApiGateway, toApiGateway } from '../http/adapters.js';

// Built once per Lambda container and reused across invocations.
const router = buildRouter(buildServices());

export async function handler(event: APIGatewayProxyEventV2WithJWTAuthorizer): Promise<APIGatewayProxyStructuredResultV2> {
  return toApiGateway(await router.handle(fromApiGateway(event)));
}
