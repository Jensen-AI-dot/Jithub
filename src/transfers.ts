import type {Transfer} from './model.ts'

type Sample = Pick<Transfer,'done'|'attempt'|'mirror'> & {at:number;rate:number}

export function timing(previous: Sample|undefined, task: Transfer, now: number): Sample|undefined {
  if (task.status !== 'downloading') return
  const {done,attempt,mirror} = task
  const sample = {done,attempt,mirror,at:now,rate:0}
  if (!previous || previous.attempt !== attempt || previous.mirror !== mirror || previous.done > done) return sample
  const elapsed = now - previous.at
  if (elapsed > 5000) return sample
  if (elapsed < 150 || previous.done === done) return previous
  const rate = (done - previous.done) * 1000 / elapsed
  sample.rate = previous.rate ? previous.rate * 0.75 + rate * 0.25 : rate
  return sample
}

export function remaining(left: number, sample: Sample|undefined, now: number) {
  if (!sample?.rate || left <= 0 || now-sample.at > 5000) return ''
  const seconds = Math.ceil(left/sample.rate)
  if (seconds < 60) return `剩余 ${seconds} 秒`
  if (seconds < 3600) return `剩余 ${Math.floor(seconds/60)} 分 ${seconds%60} 秒`
  return `剩余 ${Math.floor(seconds/3600)} 小时 ${Math.floor(seconds/60)%60} 分`
}

export function retrySource(t: Transfer) {
  if (!t.tag || t.repo === '@jithub' || !/^(sha256:[a-f0-9]{64}|sha512:[a-f0-9]{128})$/i.test(t.expected??'')) return
  return t.mirror ? 'github' : 'mirror'
}
