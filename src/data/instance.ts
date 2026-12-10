import { openDatabase } from './db'
import { Repo } from './repo'

/** The app's single data store. Tests build their own Repo on a throwaway database instead. */
export const repo = new Repo(openDatabase())
