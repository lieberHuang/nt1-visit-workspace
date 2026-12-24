const local = ['localhost', '127.0.0.1'].includes(location.hostname);
export const apiRoot = local
  ? 'http://127.0.0.1:3087'
  : 'https://101.132.38.176/nt1-visit-api';
