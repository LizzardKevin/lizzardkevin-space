import './desktop-ink.css'
import './shell.mjs'
import '../src/desktop/machineSession.ts'
import { start } from './Web/main.mjs'
import str from './Bass/coat.mjs'
import sugi from './Sugi/grain.mjs'
start({str,sugi}).catch(error=>{
  document.querySelector('#busy span').textContent = error.message
  console.error(error)
})
