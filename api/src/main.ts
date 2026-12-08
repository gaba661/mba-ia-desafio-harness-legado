import { createApp } from './http/app'
import { createServices } from './container'
import { httpConfig } from './config/http'
import { uploadsConfig } from './config/uploads'

const app = createApp(createServices(uploadsConfig.dir))

app.listen(httpConfig.port, () => {
  console.log(`API rodando em http://localhost:${httpConfig.port}`)
})
