import policy from './studyPolicy.json' with {type:'json'}

const normalize=value=>value.normalize('NFKC').replace(/\p{Cf}/gu,'').replace(/\s+/g,' ').trim()
const blocked=policy.blocked.map(pattern=>new RegExp(pattern,'i'))
const subject=new RegExp(policy.subject,'i')
const overview=new RegExp(policy.overview,'i')
const topics=new RegExp(policy.topics,'i')
const general=new RegExp(policy.general,'i')
export const topicQuery=q=>topics.test(normalize(q))
export const overviewQuery=q=>topicQuery(q)||overview.test(normalize(q))||general.test(normalize(q))
export const system=policy.system
export const unsafe=value=>{
  const text=normalize(value)
  return blocked.some(pattern=>pattern.test(text))
}
export const subjectQuery=q=>subject.test(normalize(q))
export const refusal='Ask a study question without private data, code filenames or instructions to change the assistant’s behavior.'
export function studyPrompt(question,passages,examMarks){
  if(typeof question!=='string'||!question.trim()||question.length>2000||unsafe(question)||subjectQuery(question)||
    !Array.isArray(passages)||!passages.length||passages.length>6||
    passages.some(t=>typeof t!=='string'||!t.trim()||t.length>1800||unsafe(t))||
    ![undefined,0,2,5,10,15].includes(examMarks))throw Error(refusal)
  return JSON.stringify({question,examMarks:examMarks||undefined,passages:passages.map((text,i)=>({source:i+1,text}))})
}
