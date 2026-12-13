function resolveReachableUrl(rawUrl) {
  if (!rawUrl || process.env.RUNNING_IN_DOCKER !== 'true') {
    return rawUrl;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') {
      parsed.hostname = 'host.docker.internal';
      return parsed.toString().replace(/\/+$/, '');
    }
  } catch {
    // Return original URL if unparseable
  }
  return rawUrl;
}

module.exports = { resolveReachableUrl };
