import User from "../models/users.js";

// Get Judge Identity
export const getJudgeIdentity = async (req, res) => {
  try {
    res.status(200).json({
      message: "Judge identity loaded successfully.",
      judge: {
        id: req.user._id,
        name: req.user.name,
        email: req.user.email,
        university: req.user.university,
        role: req.user.role
      }
    });
  } catch (error) {
    res.status(500).json({
      message: "Failed to load judge identity.",
      error: error.message
    });
  }
};

export const listJudges = async (req, res) => {
  try {
    const judges = await User.find({ role: "judge" })
      .select("_id name email")
      .sort({ name: 1, _id: 1 });
    res.status(200).json({ judges });
  } catch (error) {
    res.status(500).json({
      message: "Failed to get judges.",
      error: error.message
    });
  }
};