import {ReactNode,useLayoutEffect,useRef} from 'react'

export function SlidingNav({className,label,active,children}:{
  className:string,label:string,active:string,children:ReactNode
}){
  const root=useRef<HTMLDivElement>(null)
  useLayoutEffect(()=>{
    const bar=root.current!
    const bubble=bar.querySelector<HTMLElement>('.nav-bubble')!
    function move(){
      const button=bar.querySelector<HTMLButtonElement>('button[data-dialog-active]')||
        bar.querySelector<HTMLButtonElement>('button[aria-current],button[aria-pressed=true]')
      if(!button||!button.offsetWidth)return
      bar.querySelector('[data-bubble]')?.removeAttribute('data-bubble')
      button.dataset.bubble=''
      bubble.style.width=button.offsetWidth+'px'
      bubble.style.height=button.offsetHeight+'px'
      bubble.style.transform='translate3d('+button.offsetLeft+'px,'+button.offsetTop+'px,0)'
      if(!bubble.dataset.ready){
        bubble.getBoundingClientRect()
        bubble.dataset.ready=''
      }
    }
    const observer=new ResizeObserver(move)
    observer.observe(bar)
    bar.querySelectorAll('button').forEach(b=>observer.observe(b))
    move()
    return ()=>observer.disconnect()
  },[active])
  return <div role="navigation" aria-label={label} className={className+' sliding-nav'} ref={root}>
    <span className="nav-bubble" aria-hidden="true"/>{children}
  </div>
}
