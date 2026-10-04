import { Router } from 'express'

import { validateRepositoryUrl } from '../controllers/repositories.controller'

export const repositoriesRouter = Router()

repositoriesRouter.post('/', validateRepositoryUrl)
