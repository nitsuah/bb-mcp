export function isLeaseExpired(expiry: number): boolean {
    return expiry < Date.now();
}
