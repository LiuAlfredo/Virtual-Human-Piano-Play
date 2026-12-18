import {readFileSync} from 'node:fs'

export function samplesFor(notes){
  const samples={}
  for(const {pitch} of notes){
    const k=Math.round(pitch/3)*3
    const file=['C','Ds','Fs','A'][k%12/3]+(Math.floor(k/12)-1)
    samples[k]??=readFileSync('assets/piano/'+file+'.mp3','base64')
  }
  return samples
}
