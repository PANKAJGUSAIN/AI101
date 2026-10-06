import { Router } from 'express'

import { getRepositoryMetadata } from '../controllers/repositories.controller'

export const repositoriesRouter = Router()

repositoriesRouter.post('/', getRepositoryMetadata)
