import type { Backend } from '@/types'
import { singboxDriver } from './singbox'
export const driverFor = (_backend?: Backend | null) => singboxDriver
export const driver = () => singboxDriver
export * from './types'
