/// <reference lib="webworker" />
import { evaluateClick } from './rustClick';
import { lockDownWorkerScope } from './lockdown';
import { createEvaluator, type BindingJob } from './rustBinding';

const scope = self as unknown as DedicatedWorkerGlobalScope;
const post = scope.postMessage.bind(scope);
const listen = scope.addEventListener.bind(scope);
lockDownWorkerScope(scope);
const evaluate = createEvaluator();
listen('message', ({ data }: MessageEvent<BindingJob[] | BindingJob>) => {
  if (!Array.isArray(data)) return post(evaluateClick(data));
  for (const job of data) post(evaluate(job));
});
post('ready');
