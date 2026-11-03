import { Module } from "@nestjs/common";

import { ParkingSessionsController } from "./parking-sessions.controller.js";
import { ParkingSessionsService } from "./parking-sessions.service.js";

/**
 * Parking sessions — the centre of the domain.
 *
 * Day 5: the scoped list. Day 6: create (with the entry QR), read, cancel,
 * and the state machine.
 */
@Module({
  controllers: [ParkingSessionsController],
  providers: [ParkingSessionsService],
})
export class ParkingSessionsModule {}
