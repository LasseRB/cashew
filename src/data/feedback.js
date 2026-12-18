// Notes on the app (server/feedback.js): the backend calls the notes layer makes.
import { api } from './source.js'

const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body) })

export const listNotes = () => api('/feedback') // { owner, me, notes }
export const addNote = (note) => post('/feedback', note).then((r) => r.note)
export const setNoteStatus = (id, status) => post('/feedback/status', { id, status }).then((r) => r.note)
export const deleteNote = (id) => post('/feedback/delete', { id })
export const replyToNote = (id, text) => post('/feedback/reply', { id, text }).then((r) => r.note)
