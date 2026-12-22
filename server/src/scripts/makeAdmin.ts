import dotenv from "dotenv";
import mongoose from "mongoose";
import connectDB from "../config/db";
import User from "../models/user.model";

dotenv.config();

const run = async () => {
    const emailArg = (process.argv[2] || "").trim().toLowerCase();
    if (!emailArg) {
        console.error("Uso: npx ts-node src/scripts/makeAdmin.ts <email>");
        process.exit(1);
    }

    await connectDB();

    const user = await User.findOneAndUpdate(
        { email: emailArg },
        { role: "admin" },
        { new: true }
    ).select("name email role");

    if (!user) {
        console.error(`No se encontró ningún usuario con el correo: ${emailArg}`);
        await mongoose.connection.close();
        process.exit(1);
    }

    console.log(`Listo: ${user.name} (${user.email}) ahora tiene role="${user.role}".`);
    await mongoose.connection.close();
};

run().catch((err) => {
    console.error("Error al promover usuario a admin:", err);
    process.exit(1);
});