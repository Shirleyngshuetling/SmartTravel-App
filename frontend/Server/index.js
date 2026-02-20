const express = require("express");
const nodemailer = require("nodemailer");
const cors = require("cors");
require("dotenv").config();

const app = express();
const port = 5002;

app.use(cors());
app.use(express.json());

function sendEmail({ recipient_email, OTP }) {
  return new Promise((resolve, reject) => {
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: process.env.MY_EMAIL,
        pass: process.env.MY_PASSWORD,
      },
    });

    const mail_configs = {
      from: process.env.MY_EMAIL,
      to: recipient_email,
      subject: "Smart Travel PASSWORD RECOVERY",
      html: `<h1>Your OTP is: ${OTP}</h1><p>Use this to reset your password.</p>`,
    };

    transporter.sendMail(mail_configs, (error) => {
      if (error) {
        console.log(error);
        return reject({ message: "Error sending email" });
      }
      return resolve({ message: "Email sent successfully" });
    });
  });
}

app.post("/send_recovery_email", (req, res) => {
  sendEmail(req.body)
    .then((response) => res.send(response.message))
    .catch((error) => res.status(500).send(error.message));
});

// IMPORTANT: Listen on your specific IP
app.listen(port, "0.0.0.0", () => {
  console.log(`Server running at http://192.168.1.104:${port}`); // change ip address
});