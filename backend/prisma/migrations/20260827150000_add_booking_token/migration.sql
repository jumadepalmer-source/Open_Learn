-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN "bookingToken" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Appointment_bookingToken_key" ON "Appointment"("bookingToken");
