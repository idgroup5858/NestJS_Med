// TypeORM CLI uchun (migration:generate / migration:run).
import 'reflect-metadata';
import '../env';
import { DataSource } from 'typeorm';
import { dataSourceOptions, dbConnectionFromEnv } from './db-config';

export default new DataSource(dataSourceOptions(dbConnectionFromEnv()));
