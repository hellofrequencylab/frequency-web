'use client'

import Image from 'next/image'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, BedSingle, House, Leaf, Sofa, X } from 'lucide-react'
import css from './collective-appointments.module.css'

const drawings = [
  "M8 45Q24 44 50 5M21 40Q2 35 4 19Q22 20 21 40M29 31Q13 21 19 7Q34 17 29 31M40 18Q34 6 52 3Q52 15 40 18M24 37Q40 27 48 39Q37 48 24 37M33 28Q44 13 60 20Q52 32 33 28M7 23L21 40M20 11L29 31M24 37L44 39M33 28L55 22M36 45L39 45",
  "M4 33Q16 47 32 39Q48 47 61 33Q47 29 40 31M4 33Q17 30 24 31M32 39Q20 27 32 6Q44 27 32 39ZM32 39Q10 38 10 15Q20 15 26 23M32 39Q54 38 54 15Q44 15 38 23M29 44L35 44M32 3V1",
  "M5 38Q8 25 22 27Q38 29 41 13Q44 4 56 3M5 44Q10 32 24 33Q40 35 46 16Q48 10 59 10M14 44Q20 39 27 39Q45 39 50 21Q54 16 60 17M33 14a9 9 0 1 1-18 0 9 9 0 1 1 18 0M23 2V0M11 6l-3-2M11 16H6M37 6l3-3",
  "M3 32Q12 27 27 32T59 32M4 38Q12 33 27 38T59 38M12 44Q17 42 27 44T51 44M19 27a13 13 0 0 1 26 0M32 10V1M23 12l-4-7M16 17l-7-5M13 24l-10-2M41 12l4-7M48 17l7-5M51 24l10-2M27 10l-1-3M37 10l1-3M16 21l-3-1M48 21l3-1"
]
export function PracticeMark({index}:{index:number}){
  return <svg viewBox="0 0 65 48" width="40" height="34" aria-hidden="true">
    <path d={drawings[index]} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
}

export function Sheet({title,children,close}:{title:string;children:ReactNode;close:()=>void}){
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const dialog=ref.current
    const trigger=document.activeElement
    dialog?.showModal()
    return ()=>{dialog?.close();if(trigger instanceof HTMLElement&&trigger.isConnected)trigger.focus({preventScroll:true})}
  },[])
  return <dialog ref={ref} className={css.sheet} aria-label={title} onCancel={e=>{e.preventDefault();close()}}
    onClick={e=>{if(e.target===e.currentTarget)close()}}>
    <div className={css.sheetBody}>
      <div className={css.line}><h3>{title}</h3><button className={css.round} type="button" aria-label="Close" onClick={close}><X size={19}/></button></div>
      {children}
    </div>
  </dialog>
}

const mainPhotos=[
  {src:'https://static.wixstatic.com/media/957034_ce6ae2906bc448349ace21990e923062~mv2.jpg',alt:'The main room with an open floor and stone fireplace'},
  {src:'https://static.wixstatic.com/media/957034_70942cd1401840f9a60cdc3b5e63437f~mv2.jpg',alt:'Mats and blankets set out for a group practice'},
]
const massagePhotos=[
  {src:'https://static.wixstatic.com/media/957034_a55e15eff0ef4744b91d7e7bfa585328~mv2.jpeg',alt:'Massage table by a woodland mural'},
  {src:'https://static.wixstatic.com/media/957034_764734e8f48c43bc92105367882b48aa~mv2.jpeg',alt:'Evening lighting by the massage table'},
]
const officePhotos=[{src:'https://static.wixstatic.com/media/957034_6cbbdb0cabb742679f82328d2d26a80d~mv2.jpeg',alt:'Two chairs beside a table and window'}]
function details(name:string){
  if(name==='Main room')return {Mark:House,photos:mainPhotos,caption:'Main room',about:'Open space for classes, movement and circles. Chairs, mats, blankets, Bluetooth speakers and a projector are available.'}
  if(name==='Counseling office')return {Mark:Sofa,photos:officePhotos,caption:'Collective seating area · office photo unconfirmed',about:'A small office for one-to-one sessions and private conversations.'}
  if(name.startsWith('Massage room'))return {Mark:BedSingle,photos:massagePhotos,caption:'Massage setup · room number unconfirmed',about:'A private space for massage and individual bodywork.'}
  return {Mark:Leaf,photos:mainPhotos,caption:'Main room shown · individual room photo pending',about:'A flexible space for individual practices and movement. Ask the team about your preferred setup.'}
}

export function LookInside({name,compact=false}:{name:string;compact?:boolean}){
  const [index,open]=useState<number|null>(null)
  const [failed,failure]=useState(false)
  const {Mark,photos,caption,about}=details(name)
  const photo=photos[index??0]
  function show(i:number|null){failure(false);open(i)}
  return <>
    <button type="button" className={css.roomLink} onClick={()=>show(0)} aria-label={'View photos and details for '+name} aria-haspopup="dialog">
      <Mark size={compact?23:34} strokeWidth={1.25}/>{compact&&name}
    </button>
    {index!==null&&<Sheet title={name} close={()=>show(null)}>
      {!failed&&<figure className={css.gallery}>
        <Image unoptimized src={photo.src} width={622} height={1108} alt={photo.alt} onError={()=>failure(true)}/>
        <figcaption>{caption}</figcaption>
      </figure>}
      {photos.length>1&&<div className={css.line}>
        <button type="button" className={css.round} aria-label="Previous photo" onClick={()=>show((index+photos.length-1)%photos.length)}><ArrowLeft size={17}/></button>
        <small aria-live="polite">{index+1} / {photos.length}</small>
        <button type="button" className={css.round} aria-label="Next photo" onClick={()=>show((index+1)%photos.length)}><ArrowRight size={17}/></button>
      </div>}
      <p>{about}</p>
    </Sheet>}
  </>
}
