import './shell.mjs'
import * as touch from '../src/mobile/studioSession.ts'
import { start } from './Web/main.mjs'
start(touch).catch(error=>{
  document.querySelector('#busy span').textContent = error.message
  console.error(error)
})
