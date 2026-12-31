import './desktop-ink.css'
import './shell.mjs'
import '../src/desktop/machineSession.ts'
import { start } from './Web/main.mjs'
start().catch(error=>{
  document.querySelector('#busy span').textContent = error.message
  console.error(error)
})
