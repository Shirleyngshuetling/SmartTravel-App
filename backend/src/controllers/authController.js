
export const registerUser = async (req, res) => {
  const { username, password } = req.body;

  if (!username || !password)
    return res.status(400).json({ message: "Username and password required" });

  res.status(201).json({ message: "User registered successfully!" });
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


