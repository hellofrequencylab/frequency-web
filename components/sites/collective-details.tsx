'use client'

import Image from 'next/image'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, BedSingle, House, Leaf, Sofa, X } from 'lucide-react'
import css from './collective-appointments.module.css'

// Hand-drawn symbols share a square viewBox and a little breathing room at the edges.
const drawings = [
  'M6 34C16 28 23 18 29 8 M16 26C7 25 5 19 5 13C12 13 18 18 16 26Z M22 19C19 9 24 5 32 3C32 11 30 16 22 19Z M14 28C22 21 29 21 36 25C31 32 22 34 14 28Z M9 17L16 26 M15 28L30 26',
  'M20 31C11 22 14 13 20 6C26 13 29 22 20 31Z M20 31C10 30 6 22 6 14C10 15 12 16 15 19 M20 31C30 30 34 22 34 14C30 15 28 16 25 19 M20 32C12 36 5 31 2 25L9 25 M20 32C28 36 35 31 38 25L31 25 M17 36H23',
  'M4 29C9 19 19 28 24 16C26 11 29 7 35 7 M7 33C14 25 23 33 29 18Q31 13 37 13 M15 36Q30 36 34 24L38 19 M17 13A5.5 5.5 0 1 1 6 13A5.5 5.5 0 1 1 17 13Z M11.5 5V3 M4 7L3 6 M19 7L20 6',
  'M3 25Q10 22 20 25T37 25 M3 30Q10 27 20 30T37 30 M10 34Q15 33 21 35T31 35 M10 20A10 10 0 0 1 30 20 M20 6V2 M13 8L11 4 M7 13L4 11 M6 19L2 18 M27 8L29 4 M33 13L36 11 M34 19L38 18',
]
export function PracticeMark({index}:{index:number}){
  return <svg viewBox="0 0 40 40" width="34" height="34" aria-hidden="true" focusable="false">
    <path d={drawings[index]} fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round"/>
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
  if(name==='Counseling office')return {Mark:Sofa,photos:officePhotos,caption:'Seating at the Collective. Office photo to come.',about:'A small office for one-to-one sessions and private conversations.'}
  if(name.startsWith('Massage room'))return {Mark:BedSingle,photos:massagePhotos,caption:'Example massage setup at the Collective.',about:'A private space for massage and individual bodywork.'}
  return {Mark:Leaf,photos:mainPhotos,caption:'Main room shown. Multi-use room photo to come.',about:'A flexible space for individual practices and movement. Ask the team about your preferred setup.'}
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
