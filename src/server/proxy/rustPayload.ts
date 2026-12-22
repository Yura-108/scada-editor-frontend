import { NextResponse } from 'next/server';
import { PROBLEM_JSON, PROBLEM_TYPE_PREFIX } from '@/shared/contracts/rust/constants';

export function rustPayloadTooLarge(limitBytes: number) {
  return NextResponse.json(
    {
      type: PROBLEM_TYPE_PREFIX + 'payload_too_large',
      code: 'payload_too_large',
      title: 'Тело запроса слишком большое',
      status: 413,
      limitBytes,
    },
    { status: 413, headers: { 'Content-Type': PROBLEM_JSON } },
  );
}
