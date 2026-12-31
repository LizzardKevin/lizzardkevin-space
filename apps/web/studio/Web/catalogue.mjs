import { voxnipWordmark } from '../../src/content/voxnip.ts'
import assembly from '../assembly.json'
import slots from '../shelf.json'
import collection from '../../src/space/volume/collection.json'
import { generatedProfileByLanguage as profile } from '../../src/generated/profile.generated.ts'
import { generatedDevStoriesByLanguage as journal } from '../../src/generated/devStories.generated.ts'

function edition(lang) {
  const {identity,sections}=profile[lang]
  return {
    name:identity.displayName, bio:identity.bio,
    profile:sections.map(({title,summary})=>({title,summary})),
    journal:journal[lang].slice().reverse().map(({number,period,title,summary,built,trouble,next})=>({
      number,period,title,paragraphs:[summary,...built,...trouble,next].filter(Boolean)
    }))
  }
}

export const spec={...assembly, archive:{zh:edition('zh'), en:edition('en')}}
export const books=slots.map(item=>{
  const work=collection[item.id]
  const photos=work.images.map(path=>import.meta.env.BASE_URL+path.slice(1))
  // Both projections use pale paper, even when the surrounding UI is dark.
  if(item.id==='tool_voxnip')photos[0]=voxnipWordmark(true)
  // The two portrait studies share a horizontal projection. The full-size
  // gallery keeps both original sheets for individual inspection.
  const slides=item.id==='game_twin_gallery'?[photos]:photos
  return {...item, photos:slides, image:photos[0], intro:work.note, en:{title:item.label,intro:work.noteEn},
    preview:work.film}
})
