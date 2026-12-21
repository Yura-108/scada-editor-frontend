/// <reference lib="webworker" />
import { lockDownWorkerScope } from './lockdown';
import { createEvaluator, type BindingJob } from './rustBinding';

const scope = self as unknown as DedicatedWorkerGlobalScope;
const post = scope.postMessage.bind(scope);
const listen = scope.addEventListener.bind(scope);
lockDownWorkerScope(scope);
const evaluate = createEvaluator();
listen('message', ({ data }: MessageEvent<BindingJob[]>) => {
  for (const job of data) post(evaluate(job));
});
post('ready');
