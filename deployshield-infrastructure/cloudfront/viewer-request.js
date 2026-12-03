function handler(event) {
  var request = event.request;
  var uri = request.uri;
  if (uri === '/docs' || uri === '/docs/') request.uri = '/docs/index.html';
  else if (uri === '/' || !/\.[^/]+$/.test(uri)) request.uri = '/index.html';
  return request;
}
