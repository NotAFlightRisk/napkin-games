// what the Workers runtime hands a Durable Object, for tests that build one by hand
export class DurableObject {
  constructor(
    protected ctx: unknown,
    protected env: unknown
  ) {}
}
