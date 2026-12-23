/** Token bucket: allows short bursts, then a steady rate. */
export class Bucket {
  private tokens: number;
  private updated = Date.now();
  private readonly burst: number;
  private readonly perSecond: number;

  constructor(burst: number, perSecond: number) {
    this.burst = burst;
    this.perSecond = perSecond;
    this.tokens = burst;
  }

  private refill() {
    const now = Date.now();
    this.tokens = Math.min(
      this.burst,
      this.tokens + ((now - this.updated) / 1000) * this.perSecond,
    );
    this.updated = now;
  }

  take(): boolean {
    this.refill();
    if (this.tokens < 1) return false;
    this.tokens--;
    return true;
  }

  get full(): boolean {
    this.refill();
    return this.tokens >= this.burst;
  }
}

/** One bucket per key, such as an IP address. */
export class KeyedBuckets {
  private readonly buckets = new Map<string, Bucket>();
  private readonly burst: number;
  private readonly perSecond: number;

  constructor(burst: number, perSecond: number) {
    this.burst = burst;
    this.perSecond = perSecond;
  }

  take(key: string): boolean {
    let bucket = this.buckets.get(key);
    if (!bucket) this.buckets.set(key, (bucket = new Bucket(this.burst, this.perSecond)));
    return bucket.take();
  }

  /** Forget keys that are back to a full allowance. */
  prune() {
    for (const [key, bucket] of this.buckets) if (bucket.full) this.buckets.delete(key);
  }
}
