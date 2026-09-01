import { Controller, Get } from "@nestjs/common";

@Controller("health")
export class HealthController {
  @Get()
  health() {
    return {
      status: "ok",
      service: "Onito Commerce API",
      version: "0.3.0",
      timestamp: new Date().toISOString(),
    };
  }
}