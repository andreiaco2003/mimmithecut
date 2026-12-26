/* Browser e Android: qui non c'è una firma Apple che scade. La versione per iPhone è in signing.ios.ts. */
export const canExpire = false;
export async function readSignExpiry(): Promise<Date | null> { return null; }
