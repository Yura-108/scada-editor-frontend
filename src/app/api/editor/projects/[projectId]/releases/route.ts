import { rustReleaseRoute } from '@/server/proxy/rustReleaseProxy';
export const GET = rustReleaseRoute('releases');
export const POST = rustReleaseRoute('releases');
