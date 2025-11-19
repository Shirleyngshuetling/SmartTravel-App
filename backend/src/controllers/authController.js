import bcrypt from "bcrypt";

export const registerUser = async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password)
    return res.status(400).json({ message: "Username and password required" });

  try {
    const hashPassword = await bcrypt.hash(password, 10);
    //Need to then save username and password to DB so add here once done!!

    res.status(201).json({
      message: "User registered successfully!",
      hashPassword, //I just added this for now to check it is working...
    });
    
  } catch(err) {
    res.status(500).json({error: err.message });
  }
 
};

export const loginUser = async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password)
      return res.status(400).json({ message: "Username and password required" });

    if (username !== "testuser" || password !== "testpass")
      return res.json({ message: "Login unsuccessful" });
        

    const token = "jwt"
    res.json({ message: "Login successful", token });
};


