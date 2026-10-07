import { Router } from 'express'

import {
  createRepositoryRecord,
  getRepositoryStatus,
} from '../controllers/repositories.controller'

export const repositoriesRouter = Router()

repositoriesRouter.post('/', createRepositoryRecord)
repositoriesRouter.get('/:repositoryId/status', getRepositoryStatus)
