import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { createDatabaseOptions } from './database-options';
import { loadApplicationEnvironment } from '../config/runtime-env';

// TypeORM CLI 不经过 Nest ConfigModule，需在创建 DataSource 前加载环境变量。
loadApplicationEnvironment();

const dataSource = new DataSource(createDatabaseOptions());

export default dataSource;
