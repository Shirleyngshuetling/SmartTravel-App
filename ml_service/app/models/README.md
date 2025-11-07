DeepFM Travel Recommendation (简要说明)

说明
- 该目录包含一个简单的 DeepFM 实现：`Model.py`。
- 它会读取仓库根 `Data_czx/` 下的数据（`users.csv`, `feedback.csv`, `attractions.csv`, `restaurants.csv`, `hotels.csv`）。

快速开始
1. 安装依赖（在 ml_service/app 下）：

```bash
pip install -r requirements.txt
```

2. 训练（快速 smoke 测试）：

```bash
python3 Model.py --data_dir ../../../Data_czx --model_dir ./artifacts --epochs 3 --test
```

3. 生成推荐（示例在 Python 中调用）：

```py
from Model import recommend_for_user
topk = recommend_for_user("u12345678", k=10, data_dir='../../../Data_czx', model_dir='./artifacts')
print(topk)
```

文件
- `Model.py`: DeepFM 的训练、保存和推荐函数。
- 训练结果会保存到 `--model_dir` 指定的目录，包含 `deepfm_model.pth` 和 `encoders.joblib`。

注意
- 为了快速迭代，脚本默认使用较小的网络和少量样本（当使用 `--test`）。要在完整数据上训练请增大 epochs、batch_size，并在有 GPU 的环境下运行。
