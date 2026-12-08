import 'dotenv/config';
import { envSchema } from 'src/config/env.schema';
import { DataSource, DataSourceOptions } from 'typeorm';

const env = envSchema
  .pick({
    DB_HOST: true,
    DB_PORT: true,
    DB_USER: true,
    DB_PASSWORD: true,
    DB_NAME: true,
  })
  .parse(process.env);
export const dataSourceConfig: DataSourceOptions = {
  type: 'mysql',
  host: env.DB_HOST,
  port: env.DB_PORT,
  username: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME,
  timezone: 'Z',
  entities: [__dirname + '/../**/*.entity{.ts,.js}'],
  migrations: [__dirname + '/migrations/*{.ts,.js}'],
  synchronize: false,
  migrationsRun: false,
};
export default new DataSource(dataSourceConfig);
