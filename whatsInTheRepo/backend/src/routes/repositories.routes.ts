import { Router } from 'express'

import {
  createRepositoryRecord,
  getRepositoryFileContents,
  getRepositoryStatus,
} from '../controllers/repositories.controller'

export const repositoriesRouter = Router()

repositoriesRouter.post('/', createRepositoryRecord)
repositoriesRouter.get('/:repositoryId/status', getRepositoryStatus)
repositoriesRouter.post('/:repositoryId/files', getRepositoryFileContents)
