declare module 'supertest' {
  const request: (app: unknown) => {
    get(url: string): any;
    post(url: string): any;
    patch(url: string): any;
    put(url: string): any;
    delete(url: string): any;
  };
  export default request;
}
