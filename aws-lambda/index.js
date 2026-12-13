// AWS Lambda health & public-cloud status endpoint (Node.js 20 runtime).
// Deploy only after creating an AWS Lambda function and least-privilege execution role.

const startedAt = new Date().toISOString();

exports.handler = async (event = {}, context = {}) => {
  const method = event.requestContext?.http?.method || event.httpMethod || 'GET';
  const path = event.rawPath || event.path || '/health';

  if (path === '/info' || path === '/api/server-info') {
    return {
      statusCode: 200,
      headers: {
        'content-type': 'application/json',
        'cache-control': 'no-store'
      },
      body: JSON.stringify({
        status: 'ok',
        service: 'hybrid-cloud-public-lambda',
        runtime: process.version,
        awsRegion: process.env.AWS_REGION || 'unknown',
        functionName: context.functionName || process.env.AWS_LAMBDA_FUNCTION_NAME || 'local',
        memoryLimitMb: context.memoryLimitInMB || process.env.AWS_LAMBDA_FUNCTION_MEMORY_SIZE || '128',
        method,
        path,
        startedAt,
        timestamp: new Date().toISOString()
      })
    };
  }

  return {
    statusCode: 200,
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store'
    },
    body: JSON.stringify({
      status: 'ok',
      service: 'hybrid-cloud-public-health',
      provider: 'aws-lambda',
      awsRegion: process.env.AWS_REGION || 'unknown',
      functionName: context.functionName || process.env.AWS_LAMBDA_FUNCTION_NAME || 'local',
      method,
      path,
      timestamp: new Date().toISOString()
    })
  };
};
