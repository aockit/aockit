#!/usr/bin/env node
import { defineCommand, runMain } from 'citty'
import { description, version } from '../package.json'

const main = defineCommand({
  meta: {
    name: 'aoc',
    description,
    version
  },
  subCommands: {
    start: () => import('./cli/start').then((command) => command.default),
    init: () => import('./cli/init').then((command) => command.default),
    readme: () => import('./cli/readme').then((command) => command.default),
    migrate: () => import('./cli/migrate').then((command) => command.default),
    login: () => import('./cli/login').then((command) => command.default),
    sync: () => import('./cli/sync').then((command) => command.default)
  }
})

void runMain(main)
